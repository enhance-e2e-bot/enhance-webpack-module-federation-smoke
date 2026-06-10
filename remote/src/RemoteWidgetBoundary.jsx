import React, { lazy } from "react";

const WidgetBadge = lazy(() => import("widgetFederation/WidgetBadge"));

export default function RemoteWidgetBoundary({ backendOrigin }) {
  return <WidgetBadge backendOrigin={backendOrigin} />;
}
