export const createInitialCustomerListState = () => ({
  page: 1,
  status: 'all',
  searchInput: '',
  search: '',
  refreshKey: 0,
})

export const getCustomerListStateAfterCreate = (state) => ({
  ...state,
  page: 1,
  status: 'all',
  searchInput: '',
  search: '',
  refreshKey: state.refreshKey + 1,
})
