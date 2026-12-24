import type { Page, Route } from '@playwright/test';
import { testConfig } from '../config/test.config';
import { ClientPortalData } from './mockClientPortal';
import { ExamAdminData } from './mockExamAdmin';
import { paginate } from './paginate';
import { serveStaticFile } from './staticFileCache';
import { academicYearOf, dateFromToday, isoDateFromToday } from './testData';

export type Json = Record<string, unknown>;
type Client = { client_id: string; client_name: string; company_name: string; email: string; contact_number: string };
type Shift = { shift_id: number; shift_name: string; start_time: string; end_time: string; early_login_minutes: number };
type ExamDate = { exam_date: string; shifts: Shift[] };
type Exam = {
  exam_id: number;
  exam_name: string;
  exam_code: string;
  exam_body: string;
  client_id: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  status: string;
  /** "1" for main, "2" for mock, or both. */
  exam_type: string;
  operator_count: number;
  schedule: ExamDate[];
};
export type Reply = { status?: number; headers?: Record<string, string>; body: Json };
type ApiRequest = { method: string; path: string; query: URLSearchParams; body: Json };
type Failure = { method: string; path: string; status: number; message: string; errors?: Json[] };

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': '*',
};

function fakeJwt(claims: Json): string {
  const encode = (value: Json) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256', kid: 'mock' })}.${encode(claims)}.bW9jaw`;
}

/**
 * In-memory stand-in for Cognito and the admin API. The deployed front end is loaded for real, but
 * every other request is answered here or blocked, so mocked tests never read or change real data.
 */
export class MockBackend {
  readonly clients: Client[] = [];
  readonly exams: Exam[] = [];
  /** Every API call received, e.g. "POST /clients". */
  readonly calls: string[] = [];
  /** The same calls with their details. */
  readonly requests: ApiRequest[] = [];
  /** Requests with no handler. The fixture fails the test if there are any. */
  readonly unhandled: string[] = [];
  /** Cognito groups given to whoever signs in. */
  groups = ['admin'];
  /** Makes the next sign-in ask for a new password, as Cognito does for a temporary one. */
  newPasswordRequired = false;
  /** The code a password reset has to give. */
  readonly resetCode = '123456';
  /** Passwords set through a first sign-in or a reset. */
  readonly newPasswords: string[] = [];
  /** Data behind the admin's per-exam pages. */
  readonly examAdmin = new ExamAdminData();

  private failures: Failure[] = [];
  private clientPortal?: ClientPortalData;

  constructor() {
    const examDate = isoDateFromToday(20);
    const shift = { shift_id: 1, shift_name: 'Morning Shift', start_time: '09:00:00', end_time: '12:00:00', early_login_minutes: 30 };
    // Seven of each: list pages hold five rows, so there is always a second page.
    for (let i = 1; i <= 7; i++) {
      this.clients.push({
        client_id: `CL-${i}`,
        client_name: `Seed Client ${i}`,
        company_name: `Seed Company ${i}`,
        email: `seed${i}@example.com`,
        contact_number: `900000000${i}`,
      });
      this.exams.push({
        exam_id: i,
        exam_name: `Seed Exam ${i}`,
        exam_code: `SEED-${i}`,
        exam_body: `Seed Company ${i}`,
        client_id: `CL-${i}`,
        academic_year: academicYearOf(dateFromToday(20)),
        start_date: examDate,
        end_date: examDate,
        status: 'created',
        exam_type: '1,2',
        operator_count: i,
        schedule: [{ exam_date: examDate, shifts: [{ ...shift }] }],
      });
    }
  }

  async install(page: Page): Promise<void> {
    await page.route(
      (url) => url.protocol.startsWith('http') && url.origin !== testConfig.app.origin,
      (route) => this.handle(route),
    );
    await page.route(`${testConfig.app.origin}/_next/static/**`, serveStaticFile);
  }

  /** Signs users in as a client, who owns every seeded exam, and adds the client portal's data. */
  useClientPortal(): ClientPortalData {
    this.groups = ['client'];
    this.clients.splice(1);
    this.clients[0].client_id = 'mock-user';
    for (const exam of this.exams) exam.client_id = 'mock-user';
    this.clientPortal = new ClientPortalData(this.exams[0]);
    return this.clientPortal;
  }

  get portalData(): ClientPortalData {
    if (!this.clientPortal) throw new Error('Call useClientPortal() first.');
    return this.clientPortal;
  }

  /** Makes the next matching API call fail, e.g. failNext('POST', '/clients', 409, 'Already exists'). */
  failNext(method: string, path: string, status: number, message: string, errors?: Json[]): void {
    this.failures.push({ method, path, status, message, errors });
  }

  /** The latest call to an endpoint. */
  lastRequest(method: string, path: string): ApiRequest {
    const request = this.requests.filter((candidate) => candidate.method === method && candidate.path === path).pop();
    if (!request) throw new Error(`${method} ${path} was never called.`);
    return request;
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });

    // File uploads are not JSON, and nothing here needs their content.
    const isJson = request.headers()['content-type']?.includes('json');
    const body: Json = (isJson && request.postDataJSON()) || {};
    let reply: Reply | undefined;
    if (url.hostname.startsWith('cognito-idp.')) {
      const action = (request.headers()['x-amz-target'] ?? '').split('.').pop() ?? '';
      this.calls.push(action);
      reply = this.takeFailure('POST', action) ?? this.cognito(action, body);
    } else if (url.pathname.startsWith('/api/') && !request.headers().authorization) {
      // Like the real API. The front end sends the user to /login when it sees this.
      reply = { status: 401, body: { message: 'Unauthorized' } };
    } else if (url.origin === ClientPortalData.uploadOrigin) {
      this.calls.push(`${request.method()} upload`);
      reply = { body: {} };
    } else if (url.pathname.startsWith('/api/v1/')) {
      const path = url.pathname.replace(/^\/api\/v1(\/admin)?/, '');
      this.calls.push(`${request.method()} ${path}`);
      this.requests.push({ method: request.method(), path, query: url.searchParams, body });
      reply = this.takeFailure(request.method(), path)
        ?? this.clientPortal?.api(request.method(), path, url.searchParams, body)
        ?? this.api(request.method(), path, url.searchParams, body);
    }

    if (!reply) {
      this.unhandled.push(`${request.method()} ${url.origin}${url.pathname}`);
      return route.abort();
    }
    return route.fulfill({ status: reply.status ?? 200, headers: { ...CORS, ...reply.headers }, json: reply.body });
  }

  private takeFailure(method: string, path: string): Reply | undefined {
    const index = this.failures.findIndex((failure) => failure.method === method && failure.path === path);
    if (index < 0) return undefined;
    const [{ status, message, errors }] = this.failures.splice(index, 1);
    return { status, body: { success: false, message, data: { errors } } };
  }

  /** Answers the SRP sign-in exchange. The password is not checked: rejection is covered against real Cognito. */
  private cognito(action: string, body: Json): Reply | undefined {
    const username = (body.AuthParameters as Json | undefined)?.USERNAME ?? 'mock-user';
    switch (action) {
      case 'InitiateAuth':
        return {
          body: {
            ChallengeName: 'PASSWORD_VERIFIER',
            ChallengeParameters: {
              USERNAME: username,
              USER_ID_FOR_SRP: username,
              SALT: 'a1b2c3d4e5f60718',
              SRP_B: 'ab'.repeat(384),
              SECRET_BLOCK: Buffer.from('mock-secret-block').toString('base64'),
            },
          },
        };
      case 'RespondToAuthChallenge': {
        if (body.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
          this.newPasswords.push(String((body.ChallengeResponses as Json).NEW_PASSWORD));
        } else if (this.newPasswordRequired) {
          const ChallengeParameters = { USER_ID_FOR_SRP: 'mock-user', requiredAttributes: '[]', userAttributes: '{}' };
          return { body: { ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: 'mock-session', ChallengeParameters } };
        }
        const now = Math.floor(Date.now() / 1000);
        const claims = { sub: 'mock-user', iat: now, exp: now + 3600, 'cognito:groups': this.groups };
        return {
          body: {
            ChallengeParameters: {},
            AuthenticationResult: {
              AccessToken: fakeJwt({ ...claims, token_use: 'access', username: 'mock-user' }),
              IdToken: fakeJwt({ ...claims, token_use: 'id', 'cognito:username': 'mock-user' }),
              RefreshToken: 'mock-refresh-token',
              ExpiresIn: 3600,
              TokenType: 'Bearer',
            },
          },
        };
      }
      case 'GetUser':
        return { body: { Username: 'mock-user', UserAttributes: [{ Name: 'email', Value: 'client@example.com' }] } };
      case 'ForgotPassword':
        return { body: { CodeDeliveryDetails: { DeliveryMedium: 'EMAIL', Destination: 'c***@e***', AttributeName: 'email' } } };
      case 'ConfirmForgotPassword':
        if (body.ConfirmationCode !== this.resetCode) {
          const message = 'Invalid verification code provided, please try again.';
          return { status: 400, body: { __type: 'CodeMismatchException', message } };
        }
        this.newPasswords.push(String(body.Password));
        return { body: {} };
      case 'GlobalSignOut':
      case 'RevokeToken':
        return { body: {} };
      default:
        return undefined;
    }
  }

  private api(method: string, path: string, query: URLSearchParams, body: Json): Reply | undefined {
    switch (`${method} ${path}`) {
      case 'GET /dashboard': {
        const list = paginate(this.exams, query);
        const cards = { total_exam: this.exams.length, total_operator: 3, total_candidate: 1200, total_centers: 4 };
        const exams = list.data.map((exam) => ({ ...exam, candidate_count: 100 }));
        return { body: { ...list, data: { cards, exams } } };
      }
      case 'GET /clients':
        return { body: paginate(this.clients, query) };
      case 'POST /clients': {
        if (this.clients.some((client) => client.email === body.email)) {
          return { status: 409, body: { success: false, message: 'Client with this email already exists' } };
        }
        const client: Client = {
          client_id: `CL-${this.clients.length + 1}`,
          client_name: String(body.clientName),
          company_name: String(body.companyName),
          email: String(body.email),
          contact_number: String(body.contactNumber),
        };
        this.clients.unshift(client);
        return { status: 201, body: { success: true, data: client } };
      }
      case 'GET /exams': {
        const clientId = query.get('clientId');
        return { body: paginate(this.exams.filter((exam) => !clientId || exam.client_id === clientId), query) };
      }
      case 'GET /exam-creation/academic-years':
        return { body: { success: true, data: [-365, 0, 365].map((days) => academicYearOf(dateFromToday(days))) } };
      case 'POST /exam-creation/details': {
        const exam = { ...body, exam_id: this.exams.length + 1, status: 'draft', operator_count: 0, schedule: [] } as unknown as Exam;
        this.exams.unshift(exam);
        return { status: 201, body: { success: true, data: { exam_id: exam.exam_id } } };
      }
    }

    // The page header asks for the user's exams; the admin portal does not show them.
    if (method === 'GET' && path.startsWith('/exams/user/')) return { body: { success: true, data: [] } };

    const findExam = (id: string) => this.exams.find((exam) => String(exam.exam_id) === id);
    const [, id, action, item] = /^\/exam-creation\/(\d+)\/(\w+)(?:\/([\w-]+))?$/.exec(path) ?? [];
    const exam = findExam(id);
    if (!exam) {
      const [, examId] = /^\/exams\/(\d+)\//.exec(path) ?? [];
      return this.examAdmin.api(method, path, query, body, findExam(examId)?.exam_type ?? '');
    }
    switch (`${method} ${action}`) {
      case 'POST edit':
        return { body: { success: true, data: { exam_details: exam, schedule: exam.schedule } } };
      case 'GET details':
        return { body: { success: true, data: exam } };
      case 'PATCH details':
        Object.assign(exam, body);
        return { body: { success: true } };
      case 'GET schedule':
        return { body: { success: true, data: exam.schedule } };
      case 'DELETE dates':
        exam.schedule = exam.schedule.filter(({ exam_date }) => exam_date !== item);
        return { body: { success: true } };
      case 'DELETE shifts':
        for (const date of exam.schedule) date.shifts = date.shifts.filter(({ shift_id }) => String(shift_id) !== item);
        return { body: { success: true } };
      case 'POST schedule':
      case 'PUT schedule': {
        const dates = body.exam_dates as ExamDate[];
        exam.schedule = dates.map((date, dateIndex) => ({
          ...date,
          shifts: date.shifts.map((shift, index) => ({ ...shift, shift_id: dateIndex * 10 + index + 1 })),
        }));
        return { body: { success: true } };
      }
      case 'GET review':
        return { body: { success: true, data: { exam_details: exam, schedule: exam.schedule } } };
      case 'POST submit':
        exam.status = body.is_submit ? 'created' : 'draft';
        return { body: { success: true } };
      default:
        return undefined;
    }
  }
}
