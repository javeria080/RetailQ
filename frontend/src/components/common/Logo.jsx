/**
 * RETAILQ - Logo
 * The gradient-purple square mark + "retailQ" wordmark used in the
 * sidebar and on the auth screens. `variant="light"` is for use on
 * the dark hero panel (white wordmark); `variant="dark"` (default)
 * is for use on white backgrounds.
 */
function Logo({ variant = 'dark', showTagline = false, size = 'md' }) {
  const isLight = variant === 'light';
  const boxSize = size === 'sm' ? 'w-8 h-8' : 'w-10 h-10';
  const iconSize = size === 'sm' ? 16 : 20;
  const textSize = size === 'sm' ? 'text-base' : 'text-xl';

  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`${boxSize} shrink-0 rounded-xl bg-primary-gradient flex items-center justify-center shadow-md shadow-primary-900/20`}
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M12 2 L20 12 L12 22 L4 12 Z"
            stroke="white"
            strokeWidth="1.8"
            strokeLinejoin="round"
            fill="none"
          />
          <circle cx="12" cy="12" r="2.5" fill="white" />
        </svg>
      </div>
      <div className="leading-tight">
        <span className={`font-bold ${textSize} ${isLight ? 'text-white' : 'text-gray-900 dark:text-slate-100'}`}>
          retail<span className={isLight ? 'text-primary-200' : 'text-primary-600 dark:text-primary-400'}>Q</span>
        </span>
        {showTagline && (
          <p className={`text-[11px] tracking-wide -mt-0.5 ${isLight ? 'text-primary-200/80' : 'text-gray-400 dark:text-slate-500'}`}>
            AI Vision Platform
          </p>
        )}
      </div>
    </div>
  );
}

export default Logo;
