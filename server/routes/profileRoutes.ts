import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { getUserProfile, upsertUserProfile } from '../services/healthDataService.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const profile = await getUserProfile(req.user!.id, req.user!.email);
    res.json({ profile });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load user profile.',
    });
  }
});

router.put('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
    if (!fullName) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }

    const toNum = (v: unknown) => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };

    const saved = await upsertUserProfile(req.user!.id, req.user!.email, {
      fullName,
      age: toNum(body.age),
      gender: typeof body.gender === 'string' ? body.gender.trim().slice(0, 40) : null,
      heightCm: toNum(body.heightCm),
      weightKg: toNum(body.weightKg),
      dailyStepGoal: toNum(body.dailyStepGoal),
      sleepGoalHours: toNum(body.sleepGoalHours),
      timezone: typeof body.timezone === 'string' ? body.timezone.trim().slice(0, 80) : 'UTC',
      onboardingCompleted: true,
    });

    res.json({ profile: saved });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save user profile.',
    });
  }
});

export default router;
