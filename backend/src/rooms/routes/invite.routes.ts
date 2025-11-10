import { Router } from 'express';

import inviteController from '@rooms/controllers/invite.controller';
import { authenticate } from '@auth/middlewares/authenticate';

const router = Router();

router.use(authenticate);

router.post('/:token/accept', inviteController.acceptInvite);

export default router;
