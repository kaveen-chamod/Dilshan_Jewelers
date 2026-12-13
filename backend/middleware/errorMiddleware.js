const ApiError = require("../utils/ApiError");

const notFoundHandler = (req, res, next) => {
  next(new ApiError(404, "Route not found."));
};

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const statusCode =
    Number.isInteger(error.statusCode) && error.statusCode >= 400
      ? error.statusCode
      : Number.isInteger(error.status) && error.status >= 400
        ? error.status
        : 500;
  const isExpectedError = error instanceof ApiError;
  const response = {
    status: "error",
    message: isExpectedError
      ? error.message
      : statusCode < 500
        ? "The request could not be processed."
        : "An unexpected server error occurred.",
  };

  if (isExpectedError && Array.isArray(error.errors)) {
    response.errors = error.errors;
  }

  if (statusCode >= 500) {
    console.error(`API request failed: ${error.message}`);
  }

  return res.status(statusCode).json(response);
};

module.exports = { errorHandler, notFoundHandler };
