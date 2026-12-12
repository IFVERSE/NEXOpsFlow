type SkeletonProps = { width: string; height: string };

export function Skeleton({ width, height }: SkeletonProps) {
  return <div className="workspace-skeleton" style={{ inlineSize: width, blockSize: height }} aria-hidden="true" />;
}
