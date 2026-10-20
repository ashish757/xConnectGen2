import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { useForgotPasswordMutation } from '../api/apiSlice';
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

const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(1, 'Please enter your admission number or email'),
});

type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;

export function ForgotPasswordPage() {
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const [forgotPassword, { isLoading }] = useForgotPasswordMutation();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      identifier: '',
    },
  });

  const onSubmit = async (data: ForgotPasswordFormData) => {
    setErrorMessage(null);
    try {
      await forgotPassword({ identifier: data.identifier }).unwrap();
      // On success: always navigate to /reset-password with confirmation and identifier in state only
      navigate('/reset-password', {
        state: {
          identifier: data.identifier,
          confirmation: 'If the account exists, a code has been sent to the registered college email',
        },
      });
    } catch (err: any) {
      if (err?.status === 429) {
        setErrorMessage('Too many attempts. Please wait a minute and try again.');
      } else {
        // Uniform response to prevent account enumeration: proceed to reset-password
        navigate('/reset-password', {
          state: {
            identifier: data.identifier,
            confirmation: 'If the account exists, a code has been sent to the registered college email',
          },
        });
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 sm:p-6">
      <Card className="w-full max-w-sm sm:max-w-md shadow-sm border">
        <CardHeader className="space-y-1 text-center">
          <CardTitle className="text-2xl font-bold tracking-tight">Forgot Password</CardTitle>
          <CardDescription className="text-sm text-muted-foreground">
            Enter your admission number or college email to receive a password reset code
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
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

            <Button type="submit" className="w-full mt-2" disabled={isLoading}>
              {isLoading ? 'Sending code...' : 'Send reset code'}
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
