const { randomUUID } = require("node:crypto");
const { createReadStream } = require("node:fs");
const { access, mkdir, stat, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { Storage } = require("@google-cloud/storage");
const { AppError } = require("./app-error");

const MIME_TO_EXTENSION = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/heif": ".heif",
};

const EXTENSION_TO_MIME = Object.fromEntries(
  Object.entries(MIME_TO_EXTENSION).map(([mimeType, extension]) => [
    extension,
    mimeType,
  ])
);

const ALLOWED_IMAGE_MIME_TYPES = Object.keys(MIME_TO_EXTENSION);

function sanitizeAssetName(rawAssetName) {
  const assetName = path.posix.basename(rawAssetName || "");
  if (
    !assetName ||
    assetName !== rawAssetName ||
    !/^[A-Za-z0-9._-]+$/.test(assetName)
  ) {
    throw new AppError({
      status: 400,
      code: "INVALID_MEDIA_ASSET",
      message: "Invalid media asset path.",
    });
  }
  return assetName;
}

function mimeTypeToExtension(mimeType) {
  const extension = MIME_TO_EXTENSION[mimeType];
  if (!extension) {
    throw new AppError({
      status: 400,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: `Unsupported image type ${mimeType}.`,
      details: {
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
      },
    });
  }
  return extension;
}

function inferMimeTypeFromAssetName(assetName) {
  return (
    EXTENSION_TO_MIME[path.extname(assetName).toLowerCase()] ||
    "application/octet-stream"
  );
}

function buildAssetName(mimeType) {
  return `${randomUUID()}${mimeTypeToExtension(mimeType)}`;
}

function buildPublicUrl(publicBaseUrl, assetName) {
  return `${publicBaseUrl}/media/listing-photos/${assetName}`;
}

class LocalMediaStorage {
  constructor(config) {
    this.publicBaseUrl = config.media.publicBaseUrl;
    this.listingPhotoDir = path.resolve(config.media.localRoot, "listing-photos");
  }

  async storeListingPhoto(input) {
    const assetName = buildAssetName(input.mimeType);
    const filePath = path.join(this.listingPhotoDir, assetName);
    await mkdir(this.listingPhotoDir, { recursive: true });
    await writeFile(filePath, input.buffer);

    return {
      assetName,
      contentLength: input.contentLength,
      mimeType: input.mimeType,
      originalFileName: input.originalFileName || null,
      url: buildPublicUrl(this.publicBaseUrl, assetName),
    };
  }

  async getListingPhoto(assetName) {
    const safeAssetName = sanitizeAssetName(assetName);
    const filePath = path.join(this.listingPhotoDir, safeAssetName);

    try {
      await access(filePath);
    } catch (error) {
      if (error && error.code === "ENOENT") {
        throw new AppError({
          status: 404,
          code: "MEDIA_ASSET_NOT_FOUND",
          message: "Media asset not found.",
        });
      }
      throw error;
    }

    const fileStat = await stat(filePath);
    return {
      assetName: safeAssetName,
      contentLength: fileStat.size,
      contentType: inferMimeTypeFromAssetName(safeAssetName),
      cacheControl: "public, max-age=31536000, immutable",
      stream: createReadStream(filePath),
    };
  }
}

class GcsMediaStorage {
  constructor(config) {
    this.publicBaseUrl = config.media.publicBaseUrl;
    this.bucket = new Storage({
      projectId: config.storage.projectId || undefined,
    }).bucket(config.media.bucketName);
  }

  getObjectPath(assetName) {
    return `listing-photos/${sanitizeAssetName(assetName)}`;
  }

  async storeListingPhoto(input) {
    const assetName = buildAssetName(input.mimeType);
    const objectPath = this.getObjectPath(assetName);
    const file = this.bucket.file(objectPath);

    await file.save(input.buffer, {
      resumable: false,
      contentType: input.mimeType,
      metadata: {
        cacheControl: "public, max-age=31536000, immutable",
        metadata: input.originalFileName
          ? {
              originalFileName: input.originalFileName,
            }
          : undefined,
      },
    });

    return {
      assetName,
      contentLength: input.contentLength,
      mimeType: input.mimeType,
      originalFileName: input.originalFileName || null,
      url: buildPublicUrl(this.publicBaseUrl, assetName),
    };
  }

  async getListingPhoto(assetName) {
    const safeAssetName = sanitizeAssetName(assetName);
    const file = this.bucket.file(this.getObjectPath(safeAssetName));
    const [exists] = await file.exists();

    if (!exists) {
      throw new AppError({
        status: 404,
        code: "MEDIA_ASSET_NOT_FOUND",
        message: "Media asset not found.",
      });
    }

    const [metadata] = await file.getMetadata();
    return {
      assetName: safeAssetName,
      contentLength: Number(metadata.size || 0) || null,
      contentType: metadata.contentType || inferMimeTypeFromAssetName(safeAssetName),
      cacheControl: metadata.cacheControl || "public, max-age=31536000, immutable",
      stream: file.createReadStream(),
    };
  }
}

function createMediaStorage(config) {
  if (config.media.driver === "gcs") {
    return new GcsMediaStorage(config);
  }

  return new LocalMediaStorage(config);
}

module.exports = {
  ALLOWED_IMAGE_MIME_TYPES,
  createMediaStorage,
};
