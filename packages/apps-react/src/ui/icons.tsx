import type { SVGProps } from "react";

/** Small inline icons, so the library doesn't need an icon package. */
function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            {...props}
        >
            {children}
        </svg>
    );
}

export const CheckIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <path d="M20 6 9 17l-5-5" />
    </Icon>
);

export const ChevronDownIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <path d="m6 9 6 6 6-6" />
    </Icon>
);

export const ChevronUpIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <path d="m18 15-6-6-6 6" />
    </Icon>
);

export const AlertIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 8v4M12 16h.01" />
    </Icon>
);

export const SuccessIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <circle cx="12" cy="12" r="10" />
        <path d="m9 12 2 2 4-4" />
    </Icon>
);

export const InfoIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4M12 8h.01" />
    </Icon>
);

export const CloseIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <path d="M18 6 6 18M6 6l12 12" />
    </Icon>
);

export const ImageOffIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="m3 3 18 18M21 15l-5-5-3 3" />
    </Icon>
);

export const FileIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6" />
    </Icon>
);

export const DownloadIcon = (props: SVGProps<SVGSVGElement>) => (
    <Icon {...props}>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
    </Icon>
);
