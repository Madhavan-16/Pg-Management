import { Alert, Box, Typography } from '@mui/material';

/** Short numbered steps for staff workflows (electricity, rent, etc.). */
export default function ProcessHelp({ title, steps, severity = 'info', sx }) {
  if (!steps?.length) return null;
  return (
    <Alert severity={severity} sx={{ mb: 3, alignItems: 'flex-start', ...sx }}>
      <Box>
        {title && (
          <Typography variant="subtitle2" component="div" sx={{ mb: 0.5 }}>
            {title}
          </Typography>
        )}
        <Box component="ol" sx={{ m: 0, pl: 2.25, '& li': { mb: 0.35 } }}>
          {steps.map((step) => (
            <Typography key={step} component="li" variant="body2">
              {step}
            </Typography>
          ))}
        </Box>
      </Box>
    </Alert>
  );
}