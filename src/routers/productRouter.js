import { json, Router } from 'express';
import {
  handleProductCreation,
  handleProductRenaming,
  showProducts,
} from '../controllers/productController.js';
import { authorizeAdminMiddleware } from '../middlewares/authorizeAdminMiddleware.js';
import { validateBody } from '../middlewares/validateBodyMiddleware.js';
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
