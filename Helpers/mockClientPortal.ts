import type { Json, Reply } from './mockBackend';
import { paginate } from './paginate';
import { seedCenters } from './seedCenters';

type SeedExam = { exam_id: number; exam_name: string; exam_code: string; start_date: string; end_date: string };

/** Centers, candidates, operators and candidate imports for the client portal, all under one exam. */
export class ClientPortalData {
  static readonly uploadOrigin = 'https://mock-upload.example.com';

  /** Bodies of the import requests that were started. */
  readonly imports: Json[] = [];
  /** Reason the server gives for refusing the imported candidate, if any. */
  importError?: string;

  readonly centers = seedCenters();

  /** Operators of every center. */
  readonly operators = Array.from({ length: 7 }, (_, i) => ({
    operator_code: `OPR00${i + 1}`,
    operator_name: `Seed Operator ${i + 1}`,
    device_id: `DEVICE-${i + 1}`,
    login_time: '2026-01-01 03:30:00',
    enrolled_percentage: 50,
    login_address: 'Test address',
  }));

  readonly candidates = Array.from({ length: 7 }, (_, i) => ({
    rollNo: `ROLL000${i + 1}`,
    registrationNumber: `REG000${i + 1}`,
    candidateName: `Seed Candidate ${i + 1}`,
    examName: 'Seed Exam 1',
    shiftName: 'Morning Shift',
    examDate: '',
    walkin: false,
    attendanceTime: null,
    status: i < 4 ? 'Present' : 'Absent',
    attemptCount: 0,
  }));

  constructor(private readonly exam: SeedExam) {}

  api(method: string, path: string, query: URLSearchParams, body: Json): Reply | undefined {
    if (path.startsWith('/candidate-import/')) return this.import(method, path, body);
    if (method !== 'GET') return undefined;
    const shift = {
      shift_id: 1,
      exam_id: this.exam.exam_id,
      exam_date: this.exam.start_date,
      shift_name: 'Morning Shift',
      shift_code: 1,
      start_time: '09:00:00',
      end_time: '12:00:00',
      exam_mode: 1,
    };
    if (path.startsWith('/exams/user/')) {
      const { exam_id, exam_name, exam_code, start_date, end_date } = this.exam;
      const exam = { exam_id, exam_name, exam_code, exam_start_date: start_date, exam_end_date: end_date, shift: [shift] };
      return { body: { success: true, data: [exam] } };
    }

    const [, resource, center, candidate] = /^\/exams\/\d+\/(\w+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(path) ?? [];
    switch (resource) {
      case 'shifts':
        return { body: { success: true, data: [shift] } };
      case 'dashboard':
        return { body: this.dashboard(query) };
      case 'centres': {
        const { data, ...page } = paginate(this.centers, query);
        const cards = { total_enrollments: 28, total_walkins: 7, total_absent: 21, total_operators: 14 };
        return { body: { ...page, data: { cards, centre_records: data } } };
      }
      case 'center': {
        const { data, ...page } = paginate(this.candidates, query);
        const record = this.centers.find(({ center_code }) => center_code === center);
        return {
          body: {
            ...page,
            center: { centerName: record?.center_name, centerCode: center, city: record?.city },
            summary: { totalAssigned: 7, totalPresent: 4, totalAbsent: 3 },
            candidates: data,
          },
        };
      }
      case 'centers': {
        const record = this.candidates.find(({ rollNo }) => rollNo === candidate);
        const data = { roll_no: candidate, name: record?.candidateName, verification_attempts: [] };
        return { body: { success: true, data } };
      }
      case 'operators': {
        const cards = { total_operators: this.operators.length, total_devices: 7, avg_enrolled_percentage: 50 };
        const { data, ...page } = paginate(this.operators, query);
        return { body: { ...page, data: { cards, operator_stats: data } } };
      }
      default:
        return undefined;
    }
  }

  private dashboard(query: URLSearchParams): Json {
    const { data, pagination } = paginate(this.centers, query);
    const pages = { total: pagination.total, page: pagination.page, limit: pagination.limit, totalPages: pagination.total_pages };
    return {
      success: true,
      data: {
        summary: {
          enrollment_status: { completed_centres: '3', total_centres: '7', percentage: 43 },
          exam_attendance: { appeared_candidates: '28', total_candidates: '49', percentage: 57 },
          sync_status: { synced_devices: '14', total_devices: '14', percentage: 100 },
        },
        centre_stats: data.map((center) => ({
          centre: center.center_name,
          city: center.city,
          enrollment_time: '09:00',
          total_students: 7,
          appeared_students: 4,
          attendance_percentage: 57,
        })),
        pagination: pages,
      },
      pagination: pages,
    };
  }

  private import(method: string, path: string, body: Json): Reply | undefined {
    const action = path.split('/').pop();
    switch (`${method} ${action}`) {
      case 'POST presign': {
        const files = (body.files as { fileName: string }[]).map(({ fileName }) => ({
          fileName,
          uploadUrl: `${ClientPortalData.uploadOrigin}/${fileName}`,
          objectKey: `mock/${fileName}`,
        }));
        return { body: { success: true, data: { uploadId: 'mock-upload', files } } };
      }
      case 'POST init':
        return { body: { success: true, data: { jobId: 'mock-job' } } };
      case 'POST start':
        this.imports.push(body);
        return { body: { success: true } };
      case 'GET status':
        return {
          body: {
            success: true,
            status: this.importError ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED',
            totalCandidates: 1,
            counts: { succeeded: this.importError ? 0 : 1, failed: this.importError ? 1 : 0 },
            failedItems: this.importError ? [{ rowNumber: 2, errorMessage: this.importError }] : [],
          },
        };
      default:
        return undefined;
    }
  }
}
