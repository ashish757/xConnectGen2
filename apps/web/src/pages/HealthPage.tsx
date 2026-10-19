import React from 'react';
import { useGetHealthQuery } from '../api/apiSlice';

export const HealthPage: React.FC = () => {
  const { data, error, isLoading, isFetching, refetch } = useGetHealthQuery();

  if (isLoading) {
    return (
      <div>
        <p>Loading...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div>
        <h1>System Health</h1>
        <p>gateway unreachable</p>
        <button onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>
    );
  }

  const authStatus = data.services?.['auth-service']?.status ?? 'unknown';
  const userStatus = data.services?.['user-service']?.status ?? 'unknown';
  const quizStatus = data.services?.['quiz-service']?.status ?? 'unknown';

  return (
    <div>
      <h1>System Health</h1>
      <p>Overall status: {data.status}</p>
      <ul>
        <li>auth: {authStatus}</li>
        <li>user: {userStatus}</li>
        <li>quiz: {quizStatus}</li>
      </ul>
      <button onClick={() => refetch()} disabled={isFetching}>
        {isFetching ? 'Refreshing...' : 'Refresh'}
      </button>
    </div>
  );
};
