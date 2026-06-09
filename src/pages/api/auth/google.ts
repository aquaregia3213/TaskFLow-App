import type { APIRoute } from 'astro';
import { saveUser } from '../../../lib/db';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const { credential } = await request.json();
    if (!credential) {
      return new Response(JSON.stringify({ error: 'Missing credential token' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    let user;

    // Handle mock logins
    if (credential.startsWith('mock-')) {
      const mockUsers: Record<string, any> = {
        'mock-steve': {
          id: 'mock-steve',
          email: 'steve@apple.com',
          name: 'Steve Jobs',
          picture: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150'
        },
        'mock-woz': {
          id: 'mock-woz',
          email: 'woz@apple.com',
          name: 'Steve Wozniak',
          picture: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=150'
        },
        'mock-federighi': {
          id: 'mock-federighi',
          email: 'hairforceone@apple.com',
          name: 'Craig Federighi',
          picture: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&q=80&w=150'
        }
      };

      user = mockUsers[credential];
      if (!user) {
        return new Response(JSON.stringify({ error: 'Invalid mock user' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    } else {
      // Real Google JWT Verification using Google's tokeninfo API
      const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${credential}`);
      if (!response.ok) {
        return new Response(JSON.stringify({ error: 'Invalid Google ID token' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const payload = await response.json();

      // Verify audience matches if Client ID is configured in prod
      const client_id = import.meta.env.PUBLIC_GOOGLE_CLIENT_ID || "996129309025-movosf3ae8u20mj9vra27iuhap9jgci2.apps.googleusercontent.com";
      if (client_id && client_id !== 'mock' && payload.aud !== client_id) {
        return new Response(JSON.stringify({ error: 'Token audience mismatch' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      user = {
        id: payload.sub,
        email: payload.email,
        name: payload.name || payload.email.split('@')[0],
        picture: payload.picture || ''
      };
    }

    // Save user to DB and seed default tasks
    await saveUser(user);

    // Set user_session cookie (expires in 7 days)
    cookies.set('user_session', JSON.stringify(user), {
      path: '/',
      httpOnly: true, // safer; UI must read via /api/auth/me
      secure: false, // set to true on HTTPS in production if needed
      maxAge: 60 * 60 * 24 * 7,
      sameSite: 'lax'
    });

    return new Response(JSON.stringify({ success: true, user }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Error in auth endpoint:', error);
    return new Response(JSON.stringify({ error: 'Authentication failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
