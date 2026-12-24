const validRow = {
  ApplicationNo: 'APP-1',
  Name: 'QA Candidate',
  EmailId: 'qa-candidate@example.com',
  MobileNo: '9999999999',
  Gender: 'M',
  // The server requires these names: the ApplicationNo followed by _p or _s.
  Photo: 'APP-1_p.jpg',
  Sign: 'APP-1_s.png',
  AllocatedCenter: 'CTR001',
  CenterAddress: 'Test address',
  CenterPincode: '201301',
  exam_date: '01-01-2030',
  Shift: 'Morning Shift',
  RollNum: 'ROLL-1',
};

export type CandidateRow = typeof validRow;

export const buildCandidate = (overrides: Partial<CandidateRow> = {}): CandidateRow => ({ ...validRow, ...overrides });

export type UploadFile = { name: string; mimeType: string; buffer: Buffer };

/** A candidate sheet for the upload wizard. The app also reads comma-separated text in an .xls file. */
export function candidateSheet(rows: CandidateRow[], omit: (keyof CandidateRow)[] = []): UploadFile {
  const columns = (Object.keys(validRow) as (keyof CandidateRow)[]).filter((column) => !omit.includes(column));
  const lines = [columns.join(','), ...rows.map((row) => columns.map((column) => row[column]).join(','))];
  return { name: 'candidates.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(lines.join('\n')) };
}

export const file = (name: string, mimeType: string): UploadFile => ({ name, mimeType, buffer: Buffer.from('test') });

export const candidatePhotos = [file(validRow.Photo, 'image/jpeg'), file(validRow.Sign, 'image/png')];
