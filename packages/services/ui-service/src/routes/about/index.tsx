import { PageHeaderBand } from "@/components/page-header-band";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import sdk from "@open-competition-kit/sdk";

export const Route = createFileRoute("/about/")({ component: AboutPage });

const getAppConfig = createServerFn({ method: "GET" }).handler(async () => {
  const config = (await sdk.config.get()).value;
  return { name: config?.name, description: config?.description };
});

function AboutPage() {
  const fetchAppConfig = useServerFn(getAppConfig);
  const { data: config } = useQuery({
    queryKey: ["appConfig"],
    queryFn: () => fetchAppConfig(),
  });

  const appName = config?.name || "Open Competition Kit";

  return (
    <div className="min-h-screen">
      <PageHeaderBand title={`About ${appName}`} />
      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="max-w-3xl space-y-5 text-base leading-relaxed text-muted-foreground">
          <p>
            {config?.description ||
              "Open Competition Kit hosts programming competitions and AI challenges."}
          </p>
        </div>
      </main>
    </div>
  );
}
