import { queryOptions } from '@tanstack/react-query';
import type { Credentials, PasswordChange, PasswordReset, UserInfo } from '#shared/api.ts';
import { api } from '../../app/api.ts';
import { queryClient } from '../../app/queries.ts';

/** All accounts. Only an administrator gets an answer. */
export const usersQuery = queryOptions({
  queryKey: ['users'],
  queryFn: ({ signal }) => api.get<UserInfo[]>('/api/users', { signal }),
});

const updateUsers = (update: (users: UserInfo[]) => UserInfo[]) =>
  queryClient.setQueryData(usersQuery.queryKey, (users) => users && update(users));

export const createUser = async (account: Credentials): Promise<void> => {
  const user = await api.post<UserInfo>('/api/users', account);
  updateUsers((users) => [...users, user]);
};

export const deleteUser = async (id: number): Promise<void> => {
  await api.delete(`/api/users/${id}`);
  updateUsers((users) => users.filter((user) => user.id !== id));
};

export const resetPassword = (id: number, reset: PasswordReset): Promise<void> =>
  api.post(`/api/users/${id}/password`, reset);

export const changePassword = (change: PasswordChange): Promise<void> => api.post('/api/password', change);

/** What is wrong with a new password. The server has the same rule. */
export const passwordProblem = (password: string): string | null =>
  password.length < 8 ? 'Das Passwort braucht mindestens 8 Zeichen.' : null;

/** Names count as the same whatever their case, as they do for the server. */
export const isSameName = (a: string, b: string): boolean => {
  const [first, second] = [a, b].map((name) => name.normalize('NFC').trim().toLowerCase());
  return first === second;
};
