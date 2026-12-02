/**
 * RETAILQ - Product Controller
 * Base path: /api/v1/products
 */
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const buildCrudController = require('../../common/BaseController');
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const ApiError = require('../../common/ApiError');
const env = require('../../config/env');
const { HTTP_STATUS, ROLES } = require('../../config/constants');
const { emitRetailEvent } = require('../notifications/event-notifications.helper');
const service = require('./products.service');

const crud = buildCrudController(service, {
  entityName: 'Product',
  onAfterCreate: async (record, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'PRODUCT_CREATED',
      entity: 'Product',
      entityId: record?.id,
      title: `Product added: ${record?.name}`,
      message: `${req.user?.fullName || 'User'} added product "${record?.name}" (${record?.sku}).`,
      type: 'SUCCESS',
      link: '/products',
      roles: [ROLES.ADMIN, ROLES.MANAGER],
      newValues: { name: record?.name, sku: record?.sku, unitPrice: record?.unitPrice },
      ipAddress: req.ip,
    });
  },
  onAfterUpdate: async (record, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'PRODUCT_UPDATED',
      entity: 'Product',
      entityId: record?.id,
      title: `Product updated: ${record?.name}`,
      message: `${req.user?.fullName || 'User'} updated product "${record?.name}" (${record?.sku}).`,
      type: 'INFO',
      link: '/products',
      roles: [ROLES.ADMIN, ROLES.MANAGER],
      newValues: { name: record?.name, sku: record?.sku, unitPrice: record?.unitPrice },
      ipAddress: req.ip,
    });
  },
  onAfterDelete: async (id, existingBefore, req) => {
    const label = existingBefore?.name ? `${existingBefore.name} (${existingBefore.sku})` : id;
    await emitRetailEvent({
      actor: req.user,
      action: 'PRODUCT_DELETED',
      entity: 'Product',
      entityId: id,
      title: `Product removed: ${existingBefore?.name || 'Product'}`,
      message: `${req.user?.fullName || 'User'} deleted product ${label}.`,
      type: 'WARNING',
      link: '/products',
      roles: [ROLES.ADMIN, ROLES.MANAGER],
      ipAddress: req.ip,
    });
  },
});

const IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function imagesDir() {
  const dir = path.resolve(env.PRODUCT_IMAGES_STORAGE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const uploadImage = asyncHandler(async (req, res) => {
  const ext = path.extname(req.file.originalname || '').toLowerCase();
  if (!IMAGE_MIME[ext]) {
    throw ApiError.badRequest('Unsupported image extension');
  }
  const fileName = `${uuidv4()}${ext}`;
  const baseDir = imagesDir();
  const dest = path.resolve(baseDir, fileName);
  if (!dest.startsWith(`${baseDir}${path.sep}`)) {
    throw ApiError.badRequest('Invalid destination path');
  }
  await fs.promises.writeFile(dest, req.file.buffer);
  return res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(
      HTTP_STATUS.CREATED,
      {
        fileName,
        imageUrl: `${env.API_PREFIX}/products/images/${fileName}`,
      },
      'Product image uploaded successfully'
    )
  );
});

const getImage = asyncHandler(async (req, res) => {
  const fileName = String(req.params.fileName || '');
  if (!/^[0-9a-fA-F-]{36}\.(png|jpg|jpeg|webp|gif)$/i.test(fileName)) {
    throw ApiError.badRequest('Invalid image filename');
  }
  const baseDir = imagesDir();
  const target = path.resolve(baseDir, fileName);
  if (!target.startsWith(`${baseDir}${path.sep}`) || !fs.existsSync(target)) {
    throw ApiError.notFound('Product image not found');
  }
  const ext = path.extname(fileName).toLowerCase();
  res.setHeader('Content-Type', IMAGE_MIME[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=300');
  return res.sendFile(target);
});

module.exports = { ...crud, uploadImage, getImage };
