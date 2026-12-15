import { Router } from 'express';
import { listAllSessions } from '../auth/sessions.js';
import { asyncHandler } from '../errors.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { listUsers } from '../store/users.js';

const router = Router();

router.use(authenticate, authorize('admin'));

// Только роль admin видит пользователей и все активные подключения.
router.get(
  '/users',
  asyncHandler(async (req, res) => {
    res.json(await listUsers());
  }),
);

router.get('/sessions', (req, res) => {
  res.json(listAllSessions());
});

export default router;
