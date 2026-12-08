import { Outlet } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export function MainLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="flex-1 py-6 sm:py-8">
        <div className="public-container">
          <Outlet />
        </div>
      </main>
      <Footer />
    </div>
  );
}
