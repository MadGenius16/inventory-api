import { createSessionCookieOptions, SESSION_COOKIE_NAME } from '../config/session.js';
import { logInUser, registerUser } from '../services/authService.js';
import { endSession } from '../services/sessionService.js';

export const createRegisterHandler = ({ inviteCode, cookieSecure }) => {
  const cookieOptions = createSessionCookieOptions({ secure: cookieSecure });

  return async (req, res) => {
    const { user, sessionToken } = await registerUser(req.body, { inviteCode });

    res.cookie(SESSION_COOKIE_NAME, sessionToken, cookieOptions).status(201).json(user);
  };
};

export const createLoginHandler = ({ cookieSecure }) => {
  const cookieOptions = createSessionCookieOptions({ secure: cookieSecure });

  return async (req, res) => {
    const { user, sessionToken } = await logInUser(req.body);

    res.cookie(SESSION_COOKIE_NAME, sessionToken, cookieOptions).json(user);
  };
};

export const createLogoutHandler = ({ cookieSecure }) => {
  const cookieOptions = createSessionCookieOptions({ secure: cookieSecure });

  return async (req, res) => {
    await endSession(req.cookies[SESSION_COOKIE_NAME]);

    res.clearCookie(SESSION_COOKIE_NAME, cookieOptions).status(204).end();
  };
};

export const showCurrentUser = (req, res) => {
  res.json(req.user);
};
