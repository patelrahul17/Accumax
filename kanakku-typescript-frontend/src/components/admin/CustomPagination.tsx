import React from 'react';
import { Pagination } from '@mui/material';

interface CustomPaginationProps {
  count: number;
  page: number;
  onChange: (event: React.ChangeEvent<unknown>, page: number) => void;
  paginationVariant?: any;
  paginationShape?: 'rounded' | 'circular';
}

const CustomPagination: React.FC<CustomPaginationProps> = ({ count, page, onChange, paginationVariant, paginationShape }) => {
  return (
    <Pagination
      count={count}
      page={page}
      onChange={onChange}
      variant={paginationVariant || 'outlined'}
      shape={paginationShape || 'rounded'}
      sx={{
        '& .MuiPaginationItem-root': {
          color: '#7539FF',
          fontWeight: 'medium',
        },
        '& .MuiPaginationItem-page.Mui-selected': {
          backgroundColor: '#7539FF',
          color: 'white',
          '&:hover': {
            backgroundColor: '#7539FF',
          },
        },
        '& .MuiPaginationItem-page:hover': {
          backgroundColor: '#ede9fe',
        },
      }}
    />
  );
};

export default CustomPagination;