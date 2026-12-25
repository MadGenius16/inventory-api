import {
  createProduct,
  deleteProduct,
  listProducts,
  renameProduct,
} from '../services/productService.js';

export const handleProductCreation = async (req, res) => {
  res.status(201).json(await createProduct(req.body));
};

export const showProducts = async (req, res) => {
  res.json(await listProducts());
};

export const handleProductRenaming = async (req, res) => {
  res.json(await renameProduct(req.params.id, req.body.name));
};

export const handleProductDeletion = async (req, res) => {
  await deleteProduct(req.params.id);
  res.status(204).end();
};
