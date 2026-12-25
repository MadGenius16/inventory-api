import { json, Router } from 'express';
import {
  handleMovementCorrection,
  handleMovementRecording,
  showMovements,
} from '../controllers/movementController.js';
import {
  handleProductCreation,
  handleProductDeletion,
  handleProductRenaming,
  showProducts,
} from '../controllers/productController.js';
import { authorizeAdminMiddleware } from '../middlewares/authorizeAdminMiddleware.js';
import { validateBody } from '../middlewares/validateBodyMiddleware.js';
import { validateQuery } from '../middlewares/validateQueryMiddleware.js';
import {
  movementCorrectionSchema,
  movementListingSchema,
  movementRecordingSchema,
} from '../validation/movement.js';
import { productCreationSchema, productRenamingSchema } from '../validation/product.js';

export const productRouter = Router();

productRouter.get('/', showProducts);
productRouter.post(
  '/',
  authorizeAdminMiddleware,
  json(),
  validateBody(productCreationSchema),
  handleProductCreation,
);
productRouter.patch(
  '/:id',
  authorizeAdminMiddleware,
  json(),
  validateBody(productRenamingSchema),
  handleProductRenaming,
);
productRouter.delete('/:id', authorizeAdminMiddleware, handleProductDeletion);
productRouter.post(
  '/:id/movements',
  json(),
  validateBody(movementRecordingSchema),
  handleMovementRecording,
);
productRouter.patch(
  '/:id/movements/:movementId',
  authorizeAdminMiddleware,
  json(),
  validateBody(movementCorrectionSchema),
  handleMovementCorrection,
);
productRouter.get('/:id/movements', validateQuery(movementListingSchema), showMovements);
