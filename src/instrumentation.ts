import type { Instrumentation } from "next";
import { requestErrorLine } from "@/lib/log";

// Next still prints the stack trace; this line gives one pattern to grep in `docker logs`.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  console.error(requestErrorLine(error, request, context));
};
