import { listMovements, recordMovement } from '../services/movementService.js';

export const handleMovementRecording = async (req, res) => {
  res.status(201).json(await recordMovement(req.params.id, req.body, req.user));
};

export const showMovements = async (req, res) => {
  res.json(await listMovements(req.params.id, req.validatedQuery.page));
};
