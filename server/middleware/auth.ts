import type { Request, Response, NextFunction } from 'express';
import { getSupabaseAdmin } from '../database/supabase.ts';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
  };
  accessToken?: string;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({
        error: 'Supabase backend is not yet configured. Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.',
      });
      return;
    }

    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) {
      res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      return;
    }

    req.user = {
      id: data.user.id,
      email: data.user.email || '',
    };
    req.accessToken = token;
    next();
  } catch (err) {
    console.error('Auth verification error:', err instanceof Error ? err.message : 'Unknown error');
    res.status(401).json({ error: 'Authentication verification failed.' });
  }
}
