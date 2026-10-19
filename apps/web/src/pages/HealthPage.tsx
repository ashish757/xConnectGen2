import React from 'react';
import { useGetHealthQuery } from '@/api/apiSlice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export const HealthPage: React.FC = () => {
  const { data, error, isLoading, isFetching, refetch } = useGetHealthQuery();

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>System Health</CardTitle>
            <CardDescription>Checking status of microservices...</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">Loading...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center p-4">
        <Card className="w-full max-w-md border-destructive/50">
          <CardHeader>
            <CardTitle>System Health</CardTitle>
            <CardDescription>Gateway connection status</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-destructive">gateway unreachable</span>
              <Badge variant="destructive">down</Badge>
            </div>
          </CardContent>
          <CardFooter>
            <Button
              className="w-full sm:w-auto"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              {isFetching ? 'Refreshing...' : 'Refresh'}
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  const authStatus = data.services?.['auth-service']?.status ?? 'down';
  const userStatus = data.services?.['user-service']?.status ?? 'down';
  const quizStatus = data.services?.['quiz-service']?.status ?? 'down';
  const isAllOk = data.status === 'ok';

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4">
      <Card className="w-full max-w-md shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-xl">System Health</CardTitle>
            <Badge variant={isAllOk ? 'default' : 'destructive'}>
              {data.status}
            </Badge>
          </div>
          <CardDescription>
            Overall status: <span className="font-medium">{data.status}</span>
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="rounded-lg border p-3 divide-y">
            <div className="flex items-center justify-between py-2">
              <span className="text-sm font-medium">Auth Service</span>
              <Badge variant={authStatus === 'ok' ? 'default' : 'destructive'}>
                {authStatus}
              </Badge>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-sm font-medium">User Service</span>
              <Badge variant={userStatus === 'ok' ? 'default' : 'destructive'}>
                {userStatus}
              </Badge>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-sm font-medium">Quiz Service</span>
              <Badge variant={quizStatus === 'ok' ? 'default' : 'destructive'}>
                {quizStatus}
              </Badge>
            </div>
          </div>
        </CardContent>

        <CardFooter className="pt-2">
          <Button
            className="w-full sm:w-auto"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {isFetching ? 'Refreshing...' : 'Refresh'}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
};
