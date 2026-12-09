import { DataGrid } from '@mui/x-data-grid';

/** Shared table defaults: compact, no column menu, light borders. */
export default function SimpleDataGrid(props) {
  return (
    <DataGrid
      disableRowSelectionOnClick
      disableColumnMenu
      density="compact"
      pageSizeOptions={[25, 50, 100]}
      initialState={{ pagination: { paginationModel: { pageSize: 25 } } }}
      sx={{ border: 0, '& .MuiDataGrid-columnHeaders': { bgcolor: 'background.default' } }}
      {...props}
    />
  );
}