import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

import { EmptyState } from '../components/ui/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={<Compass className="h-5 w-5" />}
      title="Page not found"
      description="This page does not exist."
      action={<Link to="/" className="text-sm text-indigo-300 hover:underline">Back to Overview</Link>}
    />
  );
}
