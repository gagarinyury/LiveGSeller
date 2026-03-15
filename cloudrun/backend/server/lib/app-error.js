class AppError extends Error {
  constructor({ code, message, status = 500, details = null }) {
    super(message);
    this.name = "AppError";
    this.code = code || "INTERNAL_ERROR";
    this.status = status;
    this.details = details;
  }
}

function toErrorResponse(error, fallback = {}) {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        ok: false,
        code: error.code,
        message: error.message,
        details: error.details || undefined,
      },
    };
  }

  return {
    status: fallback.status || 500,
    body: {
      ok: false,
      code: fallback.code || "INTERNAL_ERROR",
      message:
        error instanceof Error
          ? error.message
          : fallback.message || "Unexpected server error.",
    },
  };
}

module.exports = {
  AppError,
  toErrorResponse,
};
