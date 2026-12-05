import { Notice, PageHeader } from "../ui/index.tsx";

export function Placeholder({ title, description, step }: { title: string; description: string; step: string }) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <Notice>
        <span className="font-medium">{step}.</span> Màn hình này sẽ được làm ở bước tiếp theo.
      </Notice>
    </>
  );
}
