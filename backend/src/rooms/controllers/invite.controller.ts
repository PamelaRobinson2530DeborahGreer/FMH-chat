import { Request, Response } from 'express';

import { inviteService } from '@rooms/services/invite.service';
import { ChannelRole, IAuthRequest, IApiResponse } from '@types';
import { asyncHandler } from '@common/middleware/error-handler';

class InviteController {
  createInvite = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const { expiresInHours, inviteeUserId } = req.body as {
      expiresInHours?: number;
      inviteeUserId?: string;
    };
    const invitation = await inviteService.createInvite(
      req.params.id,
      authReq.user!.userId,
      inviteeUserId,
      expiresInHours
    );

    const response: IApiResponse = {
      success: true,
      data: {
        invitation: {
          token: invitation.token,
          expiresAt: invitation.expiresAt,
        },
      },
    };

    res.status(201).json(response);
  });

  acceptInvite = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const channel = await inviteService.acceptInvite(req.params.token, authReq.user!.userId);

    const response: IApiResponse = {
      success: true,
      data: {
        channel: {
          _id: channel._id,
          name: channel.name,
          description: channel.description,
          visibility: channel.visibility,
          tags: channel.tags,
          role: ChannelRole.MEMBER,
        },
      },
    };

    res.status(200).json(response);
  });
}

export default new InviteController();
