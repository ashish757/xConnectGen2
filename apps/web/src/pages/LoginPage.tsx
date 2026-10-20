import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useLoginMutation } from '../api/apiSlice';
import { Role } from '@xconnect/contracts';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Button } from '../components/ui/button';
import { Alert, AlertDescription } from '../components/ui/alert';

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Please enter your admission number or email'),
  password: z.string().min(1, 'Please enter your password'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export function LoginPage() {
  const [showPassword, setShowPassword] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const [login, { isLoading }] = useLoginMutation();
  const navigate = useNavigate();
  const location = useLocation();

  const notice = location.state?.notice as string | undefined;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      identifier: '',
      password: '',
    },
  });

  const onSubmit = async (data: LoginFormData) => {
    setErrorMessage(null);
    try {
      const response = await login(data).unwrap();
      if (response.user.mustResetPassword) {
        navigate('/change-password', { replace: true });
      } else if (response.user.role === Role.STUDENT) {
        navigate('/student', { replace: true });
      } else {
        navigate('/teacher', { replace: true });
      }
    } catch (err: any) {
      if (err?.status === 401) {
        setErrorMessage('Incorrect admission number, email or password');
      } else if (err?.status === 429) {
        setErrorMessage('Too many attempts. Please wait a minute and try again.');
      } else {
        setErrorMessage('Unable to connect to the server. Please check your network connection.');
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 sm:p-6">
      <Card className="w-full max-w-sm sm:max-w-md shadow-sm border">
        <CardHeader className="space-y-1 text-center">
          <CardTitle className="text-2xl font-bold tracking-tight">Sign in</CardTitle>
          <CardDescription className="text-sm text-muted-foreground">
            Enter your credentials to access the quiz platform
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {notice && (
              <Alert role="status" aria-live="polite" className="border-primary/20 bg-primary/5 text-primary">
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            )}

            {errorMessage && (
              <Alert variant="destructive" role="alert" aria-live="assertive">
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5 text-left">
              <Label htmlFor="identifier">Admission number or email</Label>
              <Input
                id="identifier"
                type="text"
                autoComplete="username"
                disabled={isLoading}
                aria-invalid={errors.identifier ? 'true' : 'false'}
                aria-describedby={errors.identifier ? 'identifier-error' : undefined}
                {...register('identifier')}
              />
              {errors.identifier && (
                <p id="identifier-error" className="text-xs text-destructive" role="alert">
                  {errors.identifier.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5 text-left">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link
                  to="/forgot-password"
                  className="text-xs text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={isLoading}
                  className="pr-10"
                  aria-invalid={errors.password ? 'true' : 'false'}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={0}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p id="password-error" className="text-xs text-destructive" role="alert">
                  {errors.password.message}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full mt-2" disabled={isLoading}>
              {isLoading ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="flex flex-col border-t pt-4 text-center">
          <p className="text-xs text-muted-foreground">
            Students use their admission number; first-time students use their 10-digit phone number as the password.
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
