import { type SanityListingImage } from '~/lib/sanity/products';

interface ImageListProps {
    images?: SanityListingImage[];
    mobileImages?: SanityListingImage[];
    title?: string;
    className?: string;
}

export function ImageList({ images, mobileImages, title, className = '' }: ImageListProps) {
    const count = Math.max(images?.length ?? 0, mobileImages?.length ?? 0);
    if (count === 0) {
        return null;
    }

    return (
        <section
            className={`relative w-full overflow-hidden 
            h-[450px] min-h-[400px] max-h-[500px]
            w-screen max-w-[100vw] left-1/2 -translate-x-1/2
            listing-images ${className}`}
        >
            <div className="absolute inset-0 z-10 flex items-center justify-center">
                <div className="w-full h-full">
                    {title && (
                        <h3 className="text-2xl md:text-4xl font-bold text-white mb-8 text-center 
                                  drop-shadow-lg absolute top-4 left-1/2 -translate-x-1/2 z-20">
                            {title}
                        </h3>
                    )}
                    <div className="w-full h-full flex items-center justify-center">
                        {Array.from({ length: count }).map((_, index) => {
                            const desktopImage = images?.[index];
                            const mobileImage = mobileImages?.[index];
                            const fallbackImage = desktopImage ?? mobileImage;

                            if (!fallbackImage?.asset?.url) {
                                return null;
                            }

                            return (
                                <div key={index} className="relative w-full h-full">
                                    <picture className="block w-full h-full">
                                        {mobileImage?.asset?.url && (
                                            <source
                                                media="(max-width: 767px)"
                                                srcSet={mobileImage.asset.url}
                                            />
                                        )}
                                        <img
                                            src={fallbackImage.asset.url}
                                            alt={fallbackImage.alt || mobileImage?.alt || 'Listing image'}
                                            className="w-full h-full object-cover"
                                            loading={index < 2 ? 'eager' : 'lazy'}
                                        />
                                    </picture>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}
