import { usernameSignIn } from './handler.ts';
declare const Deno: { env: { get(key: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void };
Deno.serve((request) => usernameSignIn(request, {
  url: Deno.env.get('SUPABASE_URL') ?? '',
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  publicKey: 'sb_publishable_HH3H64KkPB1QNQkZSgM_5w_zv4M75Bc',
}));
