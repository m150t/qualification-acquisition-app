import type { ReactNode } from "react";
import "@aws-amplify/ui-react/styles.css";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body style={{ margin: 0, background: "#f3f6fa", color: "#16273d" }}>
        {children}
      </body>
    </html>
  );
}
