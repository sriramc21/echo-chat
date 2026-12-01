import mongoose from 'mongoose';
const { Schema } = mongoose;

export const User = mongoose.model('User', new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
}, { timestamps: true }));

const ChatSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, default: 'New chat', maxlength: 80 },
  messages: [{ _id: false, role: { type: String, enum: ['user', 'assistant'] }, content: String, createdAt: { type: Date, default: Date.now } }],
}, { timestamps: true });
ChatSchema.index({ owner: 1, updatedAt: -1 });
export const Chat = mongoose.model('Chat', ChatSchema);
