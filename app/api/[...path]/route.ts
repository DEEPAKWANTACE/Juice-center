import { errorResponse, AppError } from "@/lib/server/errors";

// Any /api path without a real route: a JSON 404 (static routes always win over this catch-all)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const notFound = (_req: Request) => errorResponse(new AppError("NOT_FOUND", "Not found"));
export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
