import { useState } from "react";
import { StudentPortal } from "./student/StudentPortal.js";
import { TeacherPortal } from "./teacher/TeacherPortal.js";

type Portal = "choose" | "teacher" | "student";

export function App() {
  const [portal, setPortal] = useState<Portal>(() =>
    sessionStorage.getItem("studentToken") ? "student" : "choose",
  );

  if (portal === "teacher") {
    return <TeacherPortal onBack={() => setPortal("choose")} />;
  }
  if (portal === "student") {
    return (
      <StudentPortal
        onBack={() => setPortal("choose")}
        onLogout={() => setPortal("choose")}
      />
    );
  }

  return (
    <main>
      <h1>Classroom Response System</h1>
      <p>請選擇登入身分。</p>
      <div className="button-row">
        <button onClick={() => setPortal("teacher")}>教師登入</button>
        <button onClick={() => setPortal("student")}>學生登入</button>
      </div>
    </main>
  );
}
