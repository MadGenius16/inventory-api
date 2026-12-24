import { registerUser } from '../services/authService.js';

export const createRegisterHandler = ({ inviteCode }) => {
  return async (req, res) => {
    const user = await registerUser(req.body, { inviteCode });

    res.status(201).json(user);
  };
};
