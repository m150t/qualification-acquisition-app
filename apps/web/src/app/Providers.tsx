"use client";

import { Amplify } from "aws-amplify";
import type { ReactNode } from "react";
import outputs from "../../amplify_outputs.json";

// 子画面の初回セッション確認より先に、ブラウザ側の設定を済ませる。
if (typeof window !== "undefined") {
  Amplify.configure(outputs);
}

export default function Providers({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
