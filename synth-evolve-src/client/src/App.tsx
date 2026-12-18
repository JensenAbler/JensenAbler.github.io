import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Synthesizer from "@/pages/Synthesizer";

// GitHub Pages build: the synth is the only page, and it is served from a
// file path (e.g. /synth-evolve.html), so it renders without a router.
function Router() {
  return <Synthesizer />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
