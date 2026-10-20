import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useResetPasswordMutation } from '../api/apiSlice';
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

const resetPasswordSchema = z
  .object({
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Code must be exactly 6 digits'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .max(128, 'New password must not exceed 128 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;

export function ResetPasswordPage() {
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const [resetPassword, { isLoading }] = useResetPasswordMutation();
  const navigate = useNavigate();
  const location = useLocation();

  const identifier = location.state?.identifier as string | undefined;
  const confirmation = location.state?.confirmation as string | undefined;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      otp: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  // If the identifier is missing from state, send the user back to /forgot-password
  if (!identifier) {
    return <Navigate to="/forgot-password" replace />;
  }

  const onSubmit = async (data: ResetPasswordFormData) => {
    setErrorMessage(null);
    try {
      await resetPassword({
        identifier,
        otp: data.otp,
        newPassword: data.newPassword,
      }).unwrap();

      navigate('/login', {
        state: { notice: 'Password reset. Please log in with your new password.' },
        replace: true,
      });
    } catch (err: any) {
      if (err?.status === 429) {
        setErrorMessage('Too many attempts. Please wait a minute and try again.');
      } else {
        // Generic failure message for any 400 or invalid code error
        setErrorMessage('The code is invalid or has expired');
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 sm:p-6">
      <Card className="w-full max-w-sm sm:max-w-md shadow-sm border">
        <CardHeader className="space-y-1 text-center">
          <CardTitle className="text-2xl font-bold tracking-tight">Reset Password</CardTitle>
          <CardDescription className="text-sm text-muted-foreground">
            Enter the 6-digit code sent to your email and set a new password
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {confirmation && !errorMessage && (
              <Alert role="status" aria-live="polite" className="border-primary/20 bg-primary/5 text-primary">
                <AlertDescription>{confirmation}</AlertDescription>
              </Alert>
            )}

            {errorMessage && (
              <Alert variant="destructive" role="alert" aria-live="assertive">
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5 text-left">
              <Label htmlFor="otp">6-digit code</Label>
              <Input
                id="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="[0-9]*"
                placeholder="123456"
                disabled={isLoading}
                aria-invalid={errors.otp ? 'true' : 'false'}
                aria-describedby={errors.otp ? 'otp-error' : undefined}
                {...register('otp')}
              />
              {errors.otp && (
                <p id="otp-error" className="text-xs text-destructive" role="alert">
                  {errors.otp.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5 text-left">
              <Label htmlFor="newPassword">New password</Label>
              <Input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                disabled={isLoading}
                aria-invalid={errors.newPassword ? 'true' : 'false'}
                aria-describedby={errors.newPassword ? 'new-password-error' : undefined}
                {...register('newPassword')}
              />
              {errors.newPassword && (
                <p id="new-password-error" className="text-xs text-destructive" role="alert">
                  {errors.newPassword.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5 text-left">
              <Label htmlFor="confirmPassword">Confirm new password</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                disabled={isLoading}
                aria-invalid={errors.confirmPassword ? 'true' : 'false'}
                aria-describedby={errors.confirmPassword ? 'confirm-password-error' : undefined}
                {...register('confirmPassword')}
              />
              {errors.confirmPassword && (
                <p id="confirm-password-error" className="text-xs text-destructive" role="alert">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full mt-2" disabled={isLoading}>
              {isLoading ? 'Resetting password...' : 'Reset password'}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="flex justify-center border-t pt-4">
          <Link
            to="/login"
            className="text-xs text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
          >
            Back to sign in
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
