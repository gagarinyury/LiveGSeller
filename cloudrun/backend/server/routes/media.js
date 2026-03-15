const express = require("express");
const multer = require("multer");
const { AppError, toErrorResponse } = require("../lib/app-error");
const { ALLOWED_IMAGE_MIME_TYPES } = require("../lib/media-storage");

function createMediaUploadMiddleware(config) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.media.maxFileSizeBytes,
      files: config.media.maxFiles,
    },
    fileFilter(_req, file, cb) {
      if (ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
        cb(null, true);
        return;
      }

      cb(
        new AppError({
          status: 400,
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: `Unsupported image type ${file.mimetype}.`,
          details: {
            allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
          },
        })
      );
    },
  });
}

function normalizeUploadError(error) {
  if (!error) {
    return null;
  }

  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return new AppError({
        status: 400,
        code: "MEDIA_FILE_TOO_LARGE",
        message: "One of the uploaded photos exceeds the maximum allowed size.",
      });
    }

    if (error.code === "LIMIT_FILE_COUNT") {
      return new AppError({
        status: 400,
        code: "MEDIA_TOO_MANY_FILES",
        message: "Too many photos were uploaded in one request.",
      });
    }
  }

  return error;
}

function createMediaRouter({
  config,
  mediaStorage,
  mediaAssetStore,
  sellerContextService,
  requireConnectedSession,
}) {
  const router = express.Router();
  const upload = createMediaUploadMiddleware(config);

  router.post("/listing-photos", async (req, res) => {
    try {
      const session = await requireConnectedSession(req, res);
      const seller = await sellerContextService.resolve(session.sessionId);
      await new Promise((resolve, reject) => {
        upload.array("photos", config.media.maxFiles)(req, res, (error) => {
          if (error) {
            reject(normalizeUploadError(error));
            return;
          }
          resolve();
        });
      });

      const files = Array.isArray(req.files) ? req.files : [];
      if (files.length === 0) {
        throw new AppError({
          status: 400,
          code: "MEDIA_FILES_REQUIRED",
          message: "Upload at least one photo in the photos field.",
        });
      }

      const storedAssets = await Promise.all(
        files.map((file) =>
          mediaStorage.storeListingPhoto({
            buffer: file.buffer,
            contentLength: file.size,
            mimeType: file.mimetype,
            originalFileName: file.originalname,
          })
        )
      );
      const assets = await Promise.all(
        storedAssets.map((asset) =>
          mediaAssetStore.create(seller.sellerKey, asset)
        )
      );

      res.status(201).json({
        ok: true,
        assets: assets.map((asset) => ({
          assetId: asset.assetId,
          assetName: asset.assetName,
          contentLength: asset.contentLength,
          mimeType: asset.mimeType,
          originalFileName: asset.originalFileName,
          url: asset.url,
        })),
      });
    } catch (error) {
      const response = toErrorResponse(error, {
        status: 400,
        code: "LISTING_PHOTO_UPLOAD_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  router.get("/listing-photos/:assetName", async (req, res) => {
    try {
      const asset = await mediaStorage.getListingPhoto(req.params.assetName);
      res.setHeader("Content-Type", asset.contentType);
      if (asset.contentLength) {
        res.setHeader("Content-Length", String(asset.contentLength));
      }
      res.setHeader("Cache-Control", asset.cacheControl);
      asset.stream.on("error", (error) => {
        res.destroy(error);
      });
      asset.stream.pipe(res);
    } catch (error) {
      const response = toErrorResponse(error, {
        status: 404,
        code: "MEDIA_ASSET_FETCH_FAILED",
      });
      res.status(response.status).json(response.body);
    }
  });

  return router;
}

module.exports = {
  createMediaRouter,
};
