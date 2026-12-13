import { Suspense } from "react";
import { BottomNav } from "@/components/layout/bottom-nav";
import { MobileHeader } from "@/components/layout/mobile-header";
import { Sidebar } from "@/components/layout/sidebar";
import { SidebarAdminItem, SidebarFooter } from "@/components/layout/sidebar-extras";
import { UserAvatar } from "@/components/layout/user-avatar";
import { Skeleton } from "@/components/ui/skeleton";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh">
      <Sidebar
        adminItem={
          <Suspense fallback={null}>
            <SidebarAdminItem />
          </Suspense>
        }
        footer={
          <Suspense fallback={<Skeleton className="h-24 rounded-xl bg-white/5" />}>
            <SidebarFooter />
          </Suspense>
        }
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader
          avatar={
            <Suspense fallback={<Skeleton className="size-9 rounded-full" />}>
              <UserAvatar />
            </Suspense>
          }
        />
        <main id="conteudo" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-28 sm:px-6 md:px-10 md:pt-10 md:pb-12">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
