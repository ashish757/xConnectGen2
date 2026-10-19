import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';

export interface ServiceHealth {
  service?: string;
  status: string;
  timestamp?: string;
}

export interface HealthApiResponse {
  status: string;
  services: {
    'auth-service'?: ServiceHealth;
    'user-service'?: ServiceHealth;
    'quiz-service'?: ServiceHealth;
    [key: string]: ServiceHealth | undefined;
  };
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  credentials: 'include',
});

const customBaseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const result = await rawBaseQuery(args, api, extraOptions);
  // Treat 503 Service Unavailable from the gateway as successful data
  if (result.error && result.error.status === 503 && result.error.data) {
    return { data: result.error.data };
  }
  return result;
};

export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: customBaseQuery,
  endpoints: (builder) => ({
    getHealth: builder.query<HealthApiResponse, void>({
      query: () => '/health',
    }),
  }),
});

export const { useGetHealthQuery } = apiSlice;
