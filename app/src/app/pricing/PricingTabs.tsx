"use client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function PricingTabs({ monitor, outlook }: { monitor: React.ReactNode; outlook: React.ReactNode }) {
  return (
    <Tabs defaultValue="monitor" className="mt-4 w-full">
      <TabsList>
        <TabsTrigger value="monitor">Monitor</TabsTrigger>
        <TabsTrigger value="outlook" data-tour="outlook-tab">Outlook</TabsTrigger>
      </TabsList>
      <TabsContent value="monitor" className="mt-4">
        {monitor}
      </TabsContent>
      <TabsContent value="outlook" className="mt-4">
        {outlook}
      </TabsContent>
    </Tabs>
  );
}
