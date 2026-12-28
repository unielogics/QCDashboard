"use client";

import { createContext, useContext } from "react";
import type { ResponseSummary } from "@/lib/leadResponse";

type Access = {
  duty?: { actorId: string; authScope: string; summary: ResponseSummary };
  loading?: boolean;
  retry?: () => void;
};

export const ResponseAccess = createContext<Access>({});
export const useResponseAccess = () => useContext(ResponseAccess);
