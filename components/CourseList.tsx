// 课程列表（纯展示组件）：8 门合成课程，标题/课时/时长逐项渲染。
export interface CourseRow {
  id: string;
  title: string;
  category: string;
  lessons: number;
  minutes: number;
}

export function CourseList({ courses }: { courses: CourseRow[] }) {
  return (
    <ul data-testid="course-list">
      {courses.map((c) => (
        <li key={c.id} data-testid={`course-${c.id}`}>
          {c.title}（{c.category}）· {c.lessons} 课时 · {c.minutes} 分钟
        </li>
      ))}
    </ul>
  );
}
