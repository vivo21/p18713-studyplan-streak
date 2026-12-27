import { listCourses } from "@/lib/study";
import { CourseList } from "@/components/CourseList";

export const dynamic = "force-dynamic";

export default async function CoursesPage() {
  const courses = await listCourses();
  return (
    <main>
      <h1>课程列表</h1>
      <CourseList courses={courses} />
    </main>
  );
}
