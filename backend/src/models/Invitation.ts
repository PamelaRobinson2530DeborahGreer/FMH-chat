import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export interface IInvitation {
  _id: Types.ObjectId;
  channelId: Types.ObjectId;
  inviterId: Types.ObjectId;
  inviteeUserId?: Types.ObjectId;
  token: string;
  expiresAt: Date;
  usedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface IInvitationDocument extends IInvitation, Document {}

export interface IInvitationModel extends Model<IInvitationDocument> {
  findByToken(token: string): Promise<IInvitationDocument | null>;
}

const invitationSchema = new Schema<IInvitationDocument, IInvitationModel>(
  {
    channelId: { type: Schema.Types.ObjectId, ref: 'Channel', required: true, index: true },
    inviterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    inviteeUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    token: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  {
    timestamps: true,
  }
);

invitationSchema.statics.findByToken = function (token: string) {
  return this.findOne({ token });
};

const Invitation = mongoose.model<IInvitationDocument, IInvitationModel>(
  'Invitation',
  invitationSchema
);

export default Invitation;
