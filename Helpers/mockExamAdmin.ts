import type { Json, Reply } from './mockBackend';
import { paginate } from './paginate';
import { seedCenters } from './seedCenters';
import { isoDateFromToday } from './testData';

type MockShift = { shift_number: number; shift_name: string; start_time: string; end_time: string; early_login_minutes: number };
type ImportRow = { row_number: number; center_code: string; status: string; error?: string };

const EXAM_START_MINUTES = 9 * 60;
const clock = (minutes: number) => [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, '0')).join(':');

/** What the admin's per-exam pages show and change. Every exam shares this one set of data. */
export class ExamAdminData {
  readonly centers = seedCenters();
  /** Rows the server refuses in the next center import. */
  importErrors: ImportRow[] = [];

  settings = {
    early_login_minutes: 30,
    biometric_required: false,
    fr_required: false,
    location_check_required: false,
    allowed_radius_meters: null as number | null,
  };

  activeMode = 'AUTO';
  mockDates: { mock_date: string; shifts: MockShift[] }[] = [];
  readonly suggestedMockDate = isoDateFromToday(15);

  readonly operators = Array.from({ length: 12 }, (_, i) => ({
    operator_id: i + 1,
    operator_code: `OPR${String(i + 1).padStart(3, '0')}`,
    operator_name: `Seed Operator ${i + 1}`,
    phone_number: `90000000${String(i + 1).padStart(2, '0')}`,
    aadhaar_number: `0000000000${String(i + 1).padStart(2, '0')}`,
    device_unique_id: `DEVICE-${i + 1}`,
    login_status: 'LOGGED_IN',
    last_logout_at: null as string | null,
    assignment: { center_code: 'CTR001', session_start: '2026-01-01 03:30:00' },
  }));

  readonly directRequests = [1, 2].map((i) => ({
    otp_request_id: i,
    full_name: `Waiting Operator ${i}`,
    mobile_number: `911111111${i}`,
    aadhaar_number: `01111111111${i}`,
    verification_remarks: null as string | null,
    status: 'PENDING',
    is_consumed: false,
    photo_url: null,
    created_at: '2026-01-01 03:30:00',
    expires_at: '2099-01-01',
  }));

  sessions = [{
    session_id: 1,
    operator_id: null,
    operator_code: 'GHOST01',
    center_code: 'CTR002',
    center_name: 'Seed Center 2',
    shift_name: 'Morning Shift',
    exam_date: '2026-01-01',
    device_unique_id: 'DEVICE-GHOST',
    session_start: '2026-01-01 03:30:00',
    last_activity_at: '2026-01-01 03:45:00',
    has_pending_direct_request: false,
  }];

  api(method: string, path: string, query: URLSearchParams, body: Json, examType: string): Reply | undefined {
    switch (`${method} ${path}`) {
      case 'POST /center-credentials/import': {
        const failed = this.importErrors.length;
        const data = { total_rows: failed + 1, created_count: 0, updated_count: 1, failed_count: failed, rows: this.importErrors };
        return { body: { success: true, message: 'Center credentials imported', data } };
      }
      case 'POST /center-credentials/devices/logout': {
        const operator = this.operators.find(({ device_unique_id }) => device_unique_id === body.device_unique_id);
        if (operator) Object.assign(operator, { login_status: 'LOGGED_OUT', last_logout_at: '2026-01-01 06:30:00' });
        this.sessions = this.sessions.filter(({ device_unique_id }) => device_unique_id !== body.device_unique_id);
        return { body: { success: true } };
      }
      case 'POST /operators/direct-requests/force-verify': {
        const request = this.directRequests.find(({ otp_request_id }) => otp_request_id === body.otp_request_id);
        Object.assign(request!, { status: 'VERIFIED', is_consumed: true, verification_remarks: body.remarks });
        return { body: { success: true } };
      }
    }

    const [, resource, item] = /^\/exams\/\d+\/([\w-]+)(?:\/([\w-]+))?$/.exec(path) ?? [];
    switch (resource) {
      case 'centres': {
        const { data, ...page } = paginate(this.centers, query);
        return { body: { ...page, data: { centre_records: data } } };
      }
      case 'centers':
        return this.centerManagement(method, item, query, body);
      case 'operators': {
        const requestQuery = new URLSearchParams({ page: query.get('direct_requests_page') ?? '1', limit: '10' });
        const requests = paginate(this.directRequests, requestQuery);
        return {
          body: {
            ...paginate(this.operators, query),
            direct_requests: requests.data,
            direct_requests_pagination: requests.pagination,
            unregistered_logged_in_sessions: this.sessions,
          },
        };
      }
      case 'settings': {
        if (method === 'PATCH') Object.assign(this.settings, body);
        const start = clock(EXAM_START_MINUTES - this.settings.early_login_minutes);
        return { body: { success: true, message: 'Exam settings updated successfully', data: { ...this.settings, early_login_time: start } } };
      }
      case 'mock':
        return this.mock(`${method} ${item}`, body, examType);
      default:
        return undefined;
    }
  }

  private centerManagement(method: string, item: string | undefined, query: URLSearchParams, body: Json): Reply | undefined {
    if (!item) {
      const { data, pagination } = paginate(this.centers, query);
      return { body: { success: true, data: { items: data, pagination } } };
    }
    if (item === 'download') {
      return { headers: { 'content-disposition': 'attachment; filename="exam-centers.xlsx"' }, body: {} };
    }
    const center = this.centers.find(({ center_id }) => String(center_id) === item);
    if (!center) return undefined;
    if (method === 'PATCH') Object.assign(center, body);
    return { body: { success: true, message: 'Exam center counts updated successfully', data: center } };
  }

  private mock(action: string, body: Json, examType: string): Reply | undefined {
    const mode = { active_mode: this.activeMode, effective_mode: this.activeMode === '2' ? '2' : '1' };
    switch (action) {
      case 'GET active-mode':
        return { body: { success: true, data: mode } };
      case 'PATCH active-mode':
        this.activeMode = String(body.active_mode);
        return { body: { success: true } };
      case 'GET dates': {
        const shifts = this.mockDates.flatMap(({ mock_date, shifts }) => shifts.map((shift) => ({ mock_date, ...shift })));
        const data = { ...mode, exam_type: examType, blocks: [], suggested_mock_dates: [this.suggestedMockDate], mock_shifts: shifts };
        return { body: { success: true, data } };
      }
      case 'PUT schedule':
        this.mockDates = body.mock_dates as typeof this.mockDates;
        return { body: { success: true } };
      default:
        return undefined;
    }
  }
}
