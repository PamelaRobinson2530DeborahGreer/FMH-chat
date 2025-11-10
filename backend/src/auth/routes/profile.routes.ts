import { Router } from 'express';

import { authenticate } from '@auth/middlewares/authenticate';
import { validate } from '@common/middleware/validator';
import { asyncHandler } from '@common/middleware/error-handler';
import profileController from '@auth/controllers/profile.controller';
import {
  changePasswordValidation,
  updateProfileValidation,
} from '@auth/validators/profile.validation';

const router = Router();

router.use(authenticate);

router.get('/', asyncHandler(profileController.getProfile));
router.patch('/', validate(updateProfileValidation), asyncHandler(profileController.updateProfile));
router.post(
  '/password',
  validate(changePasswordValidation),
  asyncHandler(profileController.changePassword)
);
router.get('/sessions', asyncHandler(profileController.listSessions));
router.delete('/sessions/:sessionId', asyncHandler(profileController.deleteSession));

export default router;
