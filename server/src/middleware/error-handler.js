export function errorHandler(error, _request, response, _next) {
  let status = Number.isInteger(error.status) ? error.status : 500;
  let code = error.code ?? "INTERNAL_SERVER_ERROR";
  let message = error.message;

  if (error.name === "ValidationError") {
    status = 400;
    code = "VALIDATION_ERROR";
    message = "One or more fields are invalid.";
  } else if (error.name === "CastError") {
    status = 400;
    code = "INVALID_ID";
    message = "The requested identifier is invalid.";
  } else if (error.code === 11000) {
    status = 409;
    code = "DUPLICATE_RESOURCE";
    message = "An account with this email already exists.";
  } else if (error.type === "entity.too.large") {
    status = 413;
    code = "REQUEST_TOO_LARGE";
    message = "The request body is too large.";
  } else if (error.type === "entity.parse.failed") {
    status = 400;
    code = "INVALID_JSON";
    message = "The request body must contain valid JSON.";
  }

  if (status >= 500) {
    console.error("Unhandled API error", _request.requestId, error.name ?? "Error", error.code ?? "NO_CODE");
    code = "INTERNAL_SERVER_ERROR";
    message = "An unexpected server error occurred.";
  } else if (!message) {
    message = "The request could not be completed.";
  }

  response.status(status).json({
    error: {
      code,
      message,
      requestId: _request.requestId,
    },
  });
}
