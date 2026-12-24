const origin = 'https://df3wq92371wgk.cloudfront.net';

export const testConfig = {
  app: {
    origin,
    baseURL: `${origin}/adminlogin`,
    dashboardURL: `${origin}/admin/dashboard`,
    clientsURL: `${origin}/admin/clients`,
    createClientURL: `${origin}/admin/clients/createClient`,
    examsURL: `${origin}/admin/exam-management`,
    createExamURL: `${origin}/admin/exam-management/create-exam`,
  },
  client: {
    loginURL: `${origin}/login`,
    dashboardURL: `${origin}/client/dashboard`,
    centersURL: `${origin}/client/center`,
    centerDetailsURL: `${origin}/client/center/details`,
    operatorsURL: `${origin}/client/center/operators`,
    examsURL: `${origin}/client/exam-management`,
    createExamURL: `${origin}/client/exam-management/create-exam`,
    uploadURL: `${origin}/client/exam-management/uploadData`,
  },
};

export type Credentials = { username: string; password: string };

/** Real credentials, read from the environment only. Undefined when either value is missing. */
function readCredentials(prefix: string): Credentials | undefined {
  const username = process.env[`${prefix}_USERNAME`];
  const password = process.env[`${prefix}_PASSWORD`];
  return username && password ? { username, password } : undefined;
}

export const getAdminCredentials = () => readCredentials('ADMIN');
export const getClientCredentials = () => readCredentials('CLIENT');
